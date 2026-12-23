using Google.Protobuf;
using Google.Protobuf.Reflection;
using Uphold;
using Kind = Google.Protobuf.Reflection.FieldDescriptorProto.Types.Type;
using Label = Google.Protobuf.Reflection.FieldDescriptorProto.Types.Label;

internal static class GoogleProtobuf_3_27_5
{
    private static FileDescriptor Read(FileDescriptorProto file) => FileDescriptor.BuildFromByteStrings([file.ToByteString()])[0];

    /// <summary>14: a comment above any part of a message can be read from that part.</summary>
    [Law]
    private static bool ACommentCanBeReadFromWhatItStandsAbove([Given(DescriptorProto.FieldFieldNumber, DescriptorProto.OneofDeclFieldNumber)] int part)
    {
        var file = new FileDescriptorProto
        {
            Name = "a.proto", Syntax = "proto3",
            MessageType = { new DescriptorProto { Name = "A", OneofDecl = { new OneofDescriptorProto { Name = "one" } }, Field = { new FieldDescriptorProto { Name = "n", Number = 1, Type = Kind.Int32, Label = Label.Optional, OneofIndex = 0 } } } },
            SourceCodeInfo = new SourceCodeInfo { Location = { new SourceCodeInfo.Types.Location { Path = { 4, 0, part, 0 }, Span = { 1, 1, 1 }, LeadingComments = "said" } } },
        };
        var a = Read(file).MessageTypes[0];
        DescriptorBase about = part == DescriptorProto.FieldFieldNumber ? a.FindFieldByName("n") : a.Oneofs[0];
        return about.Declaration?.LeadingComments == "said";
    }
}
